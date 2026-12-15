import crypto from 'crypto';
import { ENV } from '../config/env.ts';
import { isPostgresReady, onPostgresReady } from '../db/postgresClient.ts';
import { redisGetJson, redisSetJson } from '../db/redisClient.ts';
import {
  loadAllUsersFromPostgres,
  loadUserSyncFromPostgres,
  saveUserSyncInPostgres,
  upsertUserInPostgres,
  type PgUserRow,
} from '../db/repositories.ts';
import type { VerifiedGoogleProfile } from './googleAuthService.ts';
import { logger } from '../utils/logger.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  readJsonFile,
  readJsonFileSync,
  writeJsonFileAtomic,
} from './localDataStore.ts';

export type LocalUserRole = 'user' | 'admin';
export type UserAuthProvider = 'local' | 'google' | 'hybrid';

export interface StoredLocalUser {
  uid: string;
  email: string;
  displayName: string;
  avatar: string;
  avatarUrl?: string;
  color: string;
  role: LocalUserRole;
  authProvider?: UserAuthProvider;
  googleSub?: string;
  emailVerified?: boolean;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
  updatedAt: number;
  lastLoginAt?: number;
}

export interface PublicLocalUser {
  uid: string;
  email: string;
  displayName: string;
  avatar: string;
  avatarUrl?: string;
  color: string;
  role: LocalUserRole;
  authProvider: UserAuthProvider;
  emailVerified: boolean;
  createdAt: number;
  updatedAt: number;
  lastLoginAt?: number;
}

export interface VerifiedLocalJwt {
  uid: string;
  email: string;
  name: string;
  role: LocalUserRole;
  emailVerified: boolean;
  iat: number;
  exp: number;
}

export interface UserWatchHistoryRecord {
  id: string;
  mediaType: 'movie' | 'tv';
  tmdbId?: number;
  title: string;
  subtitle?: string;
  poster: string;
  backdrop?: string;
  year?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  preferLang?: 'ES' | 'LAT' | 'VOSE' | 'EN';
  bingetrixUrl?: string;
  movidyUrl?: string;
  resumeTimeSec: number;
  durationSec: number;
  watchedAt: number;
}

export interface UserFavoriteCatalogRecord {
  favId: string;
  id: string;
  tmdbId?: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: string;
  rating: string;
  overview: string;
  poster: string;
  backdrop: string;
  movidyUrl?: string;
  bingetrixUrl?: string;
  languages: string[];
  addedAt: number;
}

export interface UserFavoriteChannelRecord {
  favId: string;
  title: string;
  channelLabel: string;
  channelUrl: string;
  competition: string;
  sport: 'soccer' | 'motor' | 'basketball' | 'tennis' | 'other';
  poster?: string;
  addedAt: number;
}

export interface UserSavedRoomRecord {
  roomCode: string;
  roomName: string;
  hasPin: boolean;
  pinCode?: string;
  hostOnlyControl: boolean;
  lastActiveTitle?: string;
  queueItems: Array<Record<string, unknown>>;
  updatedAt: number;
}

export interface UserFriendRecord {
  friendId: string;
  name: string;
  avatar: string;
  color: string;
  friendCode: string;
  addedAt: number;
}

export interface UserSyncDocument {
  uid: string;
  profile: {
    displayName: string;
    avatar: string;
    color: string;
    updatedAt: number;
  };
  watchHistory: UserWatchHistoryRecord[];
  watchlist: UserFavoriteCatalogRecord[];
  favoriteChannels: UserFavoriteChannelRecord[];
  savedRooms: UserSavedRoomRecord[];
  friends: UserFriendRecord[];
  musicLibrary: Record<string, unknown> | null;
  updatedAt: number;
}

const USERS_STORE_PATH = 'users.json';
const JWT_SECRET_FILE_PATH = 'jwt-secret.json';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TOKEN_TTL_SEC = 14 * 24 * 60 * 60; // 14 days
const USER_REDIS_TTL_SEC = 300;
const SYNC_REDIS_TTL_SEC = 300;

let cachedJwtSecret: string | null = null;
let usersMap: Map<string, StoredLocalUser> | null = null;
let postgresUsersHydrated = false;
const userSyncCache = new LruTtlCache<string, UserSyncDocument>(200, 10 * 60 * 1000);
const DUMMY_TIMING_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_TIMING_HASH = '0'.repeat(128);

function normalizeAuthProvider(raw: unknown): UserAuthProvider {
  if (raw === 'google' || raw === 'hybrid') return raw;
  return 'local';
}

function mapPgRowToStoredUser(row: PgUserRow): StoredLocalUser {
  return {
    uid: row.uid,
    email: row.email.trim().toLowerCase(),
    displayName: row.display_name || 'Usuario',
    avatar: row.avatar || '🍿',
    avatarUrl: row.avatar_url || undefined,
    color: row.color || '#9146FF',
    role: row.role === 'admin' ? 'admin' : 'user',
    authProvider: normalizeAuthProvider(row.auth_provider),
    googleSub: row.google_sub || undefined,
    emailVerified: row.email_verified !== false,
    passwordSalt: row.password_salt,
    passwordHash: row.password_hash,
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
    lastLoginAt: row.last_login_at !== null ? Number(row.last_login_at) : undefined,
  };
}

async function persistSingleUserToPostgresAndRedis(user: StoredLocalUser): Promise<void> {
  await Promise.all([
    upsertUserInPostgres({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      avatar: user.avatar,
      avatarUrl: user.avatarUrl ?? null,
      color: user.color,
      role: user.role,
      authProvider: user.authProvider || 'local',
      googleSub: user.googleSub ?? null,
      emailVerified: user.emailVerified !== false,
      passwordSalt: user.passwordSalt,
      passwordHash: user.passwordHash,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      lastLoginAt: user.lastLoginAt ?? null,
    }).catch(() => false),
    redisSetJson(`auth:user:${user.uid}`, toPublicUser(user), USER_REDIS_TTL_SEC).catch(() => 'memory'),
  ]);
}

async function hydrateUsersFromPostgres(): Promise<void> {
  const rows = await loadAllUsersFromPostgres(1000).catch(() => null);
  if (!rows) return;
  const map = loadUsersSync();
  const seenInPg = new Set<string>();
  const seenEmailToPgUid = new Map<string, string>();
  let diskNeedsUpdate = false;

  for (const row of rows) {
    const mapped = mapPgRowToStoredUser(row);
    const normEmail = mapped.email.trim().toLowerCase();
    seenInPg.add(mapped.uid);
    if (normEmail) {
      seenEmailToPgUid.set(normEmail, mapped.uid);
    }
    const localExisting = map.get(mapped.uid);
    if (!localExisting || mapped.updatedAt >= localExisting.updatedAt) {
      map.set(mapped.uid, mapped);
      diskNeedsUpdate = true;
    }
  }

  for (const [localUid, localUser] of Array.from(map.entries())) {
    if (seenInPg.has(localUid)) continue;
    const normEmail = localUser.email.trim().toLowerCase();
    const canonicalPgUid = normEmail ? seenEmailToPgUid.get(normEmail) : undefined;
    if (canonicalPgUid && canonicalPgUid !== localUid) {
      map.delete(localUid);
      diskNeedsUpdate = true;
      continue;
    }
    await persistSingleUserToPostgresAndRedis(localUser);
  }

  postgresUsersHydrated = true;
  if (diskNeedsUpdate) {
    await persistUsersMapToDisk(map).catch(() => {});
  }
}

onPostgresReady(() => {
  void hydrateUsersFromPostgres().catch((err) => {
    logger.warn({ err }, 'postgres_users_hydrate_failed');
  });
});

function resolveJwtSecret(): string {
  if (cachedJwtSecret) return cachedJwtSecret;
  if (ENV.jwtSecret) {
    cachedJwtSecret = ENV.jwtSecret;
    return cachedJwtSecret;
  }
  const persisted = readJsonFileSync<{ secret?: string }>(JWT_SECRET_FILE_PATH, {});
  if (typeof persisted.secret === 'string' && persisted.secret.length >= 32) {
    cachedJwtSecret = persisted.secret;
    return cachedJwtSecret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  cachedJwtSecret = generated;
  if (ENV.nodeEnv !== 'test') {
    void writeJsonFileAtomic(JWT_SECRET_FILE_PATH, { secret: generated }, { mode: 0o600 }).catch(
      (err) => {
        logger.warn({ err }, 'jwt_secret_persist_failed');
      }
    );
  }
  return cachedJwtSecret;
}

export function hashPasswordScrypt(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return { salt, hash: derived };
}

export function verifyPasswordScrypt(password: string, salt: string, expectedHash: string): boolean {
  if (!password || !salt || !expectedHash) return false;
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashPasswordScryptAsync(
  password: string,
  saltHex?: string
): Promise<{ salt: string; hash: string }> {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return reject(err);
      resolve({ salt, hash: derivedKey.toString('hex') });
    });
  });
}

export function verifyPasswordScryptAsync(
  password: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!password || !salt || !expectedHash) return Promise.resolve(false);
  return new Promise((resolve) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derived) => {
      if (err) return resolve(false);
      const expected = Buffer.from(expectedHash, 'hex');
      if (derived.length !== expected.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derived, expected));
    });
  });
}

function timingSafeCompareText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signLocalJwt(user: Pick<StoredLocalUser, 'uid' | 'email' | 'displayName' | 'role'>): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'utf8').toString('base64url');
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sub: user.uid,
      email: user.email,
      name: user.displayName,
      role: user.role,
      email_verified: true,
      iat: nowSec,
      exp: nowSec + TOKEN_TTL_SEC,
    }),
    'utf8'
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', resolveJwtSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  return `${headerB64}.${payloadB64}.${signature}`;
}

export function verifyLocalJwt(token: string): VerifiedLocalJwt | null {
  const clean = String(token || '').trim();
  if (!clean || clean.length > 4096) return null;
  const parts = clean.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  const expectedSig = crypto
    .createHmac('sha256', resolveJwtSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  if (!timingSafeCompareText(sigB64, expectedSig)) return null;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
    };
    if (header.alg !== 'HS256') return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: unknown;
      email?: unknown;
      name?: unknown;
      role?: unknown;
      email_verified?: unknown;
      iat?: unknown;
      exp?: unknown;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof payload.sub !== 'string' ||
      !payload.sub.trim() ||
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300
    ) {
      return null;
    }

    return {
      uid: payload.sub.trim(),
      email: payload.email.trim().toLowerCase(),
      name: typeof payload.name === 'string' ? payload.name : 'Usuario',
      role: payload.role === 'admin' ? 'admin' : 'user',
      emailVerified: payload.email_verified !== false,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export function toPublicUser(user: StoredLocalUser): PublicLocalUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    avatar: user.avatar,
    avatarUrl: user.avatarUrl,
    color: user.color,
    role: user.role,
    authProvider: user.authProvider || 'local',
    emailVerified: user.emailVerified !== false,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function loadUsersSync(): Map<string, StoredLocalUser> {
  if (usersMap) return usersMap;
  const loaded = readJsonFileSync<StoredLocalUser[]>(USERS_STORE_PATH, []);
  const map = new Map<string, StoredLocalUser>();
  if (Array.isArray(loaded)) {
    for (const u of loaded) {
      if (u && typeof u.uid === 'string' && typeof u.email === 'string' && u.passwordHash && u.passwordSalt) {
        map.set(u.uid, {
          ...u,
          email: u.email.trim().toLowerCase(),
          role: u.role === 'admin' ? 'admin' : 'user',
          authProvider: normalizeAuthProvider(u.authProvider),
        });
      }
    }
  }
  usersMap = map;
  return usersMap;
}

async function persistUsersMapToDisk(map: Map<string, StoredLocalUser>): Promise<void> {
  await writeJsonFileAtomic(USERS_STORE_PATH, Array.from(map.values()), { mode: 0o600, pretty: true });
}

async function persistUserMutation(map: Map<string, StoredLocalUser>, user: StoredLocalUser): Promise<void> {
  map.set(user.uid, user);
  if (isPostgresReady()) {
    await persistSingleUserToPostgresAndRedis(user);
    void persistUsersMapToDisk(map).catch(() => {});
    return;
  }
  await Promise.all([
    persistUsersMapToDisk(map),
    persistSingleUserToPostgresAndRedis(user),
  ]);
}

function findUserByEmail(email: string): StoredLocalUser | null {
  const norm = email.trim().toLowerCase();
  const map = loadUsersSync();
  for (const user of map.values()) {
    if (user.email === norm) return user;
  }
  return null;
}

function findUserByGoogleSub(googleSub: string): StoredLocalUser | null {
  const clean = googleSub.trim();
  if (!clean) return null;
  const map = loadUsersSync();
  for (const user of map.values()) {
    if (user.googleSub === clean) return user;
  }
  return null;
}

export async function ensureInitialAdminUser(): Promise<void> {
  if (!postgresUsersHydrated) {
    await hydrateUsersFromPostgres().catch(() => {});
  }
  const adminEmail = ENV.adminEmail;
  const adminPassword = ENV.adminPassword;
  if (!adminEmail || !adminPassword) return;
  if (!EMAIL_RE.test(adminEmail) || adminPassword.length < 8) {
    logger.warn('admin_env_credentials_invalid_format');
    return;
  }

  const map = loadUsersSync();
  const existing = findUserByEmail(adminEmail);
  const now = Date.now();
  if (existing) {
    let changed = false;
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      changed = true;
    }
    if (!(await verifyPasswordScryptAsync(adminPassword, existing.passwordSalt, existing.passwordHash))) {
      const hashed = await hashPasswordScryptAsync(adminPassword);
      existing.passwordSalt = hashed.salt;
      existing.passwordHash = hashed.hash;
      changed = true;
    }
    if (changed) {
      existing.updatedAt = now;
      await persistUserMutation(map, existing);
      logger.info({ email: adminEmail }, 'initial_admin_user_updated');
    } else {
      await persistSingleUserToPostgresAndRedis(existing);
    }
    return;
  }

  const hashed = await hashPasswordScryptAsync(adminPassword);
  const adminUser: StoredLocalUser = {
    uid: `usr_admin_${crypto.randomBytes(6).toString('hex')}`,
    email: adminEmail,
    displayName: 'Administrador',
    avatar: '👑',
    color: '#9146FF',
    role: 'admin',
    authProvider: 'local',
    emailVerified: true,
    passwordSalt: hashed.salt,
    passwordHash: hashed.hash,
    createdAt: now,
    updatedAt: now,
  };
  await persistUserMutation(map, adminUser);
  logger.info({ email: adminEmail }, 'initial_admin_user_created');
}

export function isValidEmail(email: string): boolean {
  const trimmed = String(email || '').trim().toLowerCase();
  return trimmed.length <= 160 && EMAIL_RE.test(trimmed);
}

export async function registerLocalUser(params: {
  email: string;
  password: string;
  displayName?: string;
  avatar?: string;
  color?: string;
}): Promise<
  | { ok: true; user: PublicLocalUser; token: string }
  | { ok: false; status: number; error: string }
> {
  const email = String(params.email || '').trim().toLowerCase();
  const password = String(params.password || '');

  if (!isValidEmail(email)) {
    return { ok: false, status: 400, error: 'Introduce un correo electrónico válido.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { ok: false, status: 400, error: 'La contraseña debe tener entre 8 y 128 caracteres.' };
  }

  const map = loadUsersSync();
  if (findUserByEmail(email)) {
    return { ok: false, status: 409, error: 'Ya existe una cuenta registrada con ese correo.' };
  }

  const fallbackName = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 24) || 'Cineasta';
  const displayName = String(params.displayName || fallbackName).trim().slice(0, 40) || fallbackName;
  const avatar = String(params.avatar || '🍿').trim().slice(0, 16) || '🍿';
  const color =
    typeof params.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(params.color.trim())
      ? params.color.trim()
      : '#9146FF';

  const now = Date.now();
  const { salt, hash } = await hashPasswordScryptAsync(password);
  const isConfiguredAdminEmail = Boolean(ENV.adminEmail && email === ENV.adminEmail);
  const newUser: StoredLocalUser = {
    uid: `usr_${crypto.randomBytes(10).toString('hex')}`,
    email,
    displayName,
    avatar,
    color,
    role: isConfiguredAdminEmail ? 'admin' : 'user',
    authProvider: 'local',
    emailVerified: true,
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  await persistUserMutation(map, newUser);

  const token = signLocalJwt(newUser);
  return { ok: true, user: toPublicUser(newUser), token };
}

export async function authenticateLocalUser(params: {
  email: string;
  password: string;
}): Promise<
  | { ok: true; user: PublicLocalUser; token: string }
  | { ok: false; status: number; error: string }
> {
  const email = String(params.email || '').trim().toLowerCase();
  const password = String(params.password || '');

  if (!isValidEmail(email) || !password) {
    return { ok: false, status: 400, error: 'Correo o contraseña inválidos.' };
  }

  const map = loadUsersSync();
  const user = findUserByEmail(email);
  if (!user) {
    // Equalize scrypt work factor on unknown email to mitigate user-enumeration timing oracles
    await verifyPasswordScryptAsync(password, DUMMY_TIMING_SALT, DUMMY_TIMING_HASH);
    return { ok: false, status: 401, error: 'Correo o contraseña incorrectos.' };
  }
  if (!(await verifyPasswordScryptAsync(password, user.passwordSalt, user.passwordHash))) {
    return { ok: false, status: 401, error: 'Correo o contraseña incorrectos.' };
  }

  user.lastLoginAt = Date.now();
  user.updatedAt = Date.now();
  await persistUserMutation(map, user);

  const token = signLocalJwt(user);
  return { ok: true, user: toPublicUser(user), token };
}

export async function upsertGoogleUser(profile: VerifiedGoogleProfile): Promise<{
  ok: true;
  user: PublicLocalUser;
  token: string;
}> {
  const map = loadUsersSync();
  const email = profile.email.trim().toLowerCase();
  const now = Date.now();
  const existing = findUserByGoogleSub(profile.sub) || findUserByEmail(email);
  const isConfiguredAdminEmail = Boolean(ENV.adminEmail && email === ENV.adminEmail);

  if (existing) {
    existing.googleSub = profile.sub;
    existing.emailVerified = true;
    existing.authProvider = existing.authProvider === 'local' ? 'hybrid' : existing.authProvider || 'google';
    if (profile.picture) {
      existing.avatarUrl = profile.picture;
    }
    if (!existing.displayName || existing.displayName === 'Usuario') {
      existing.displayName = profile.name.slice(0, 40) || existing.displayName;
    }
    if (isConfiguredAdminEmail) {
      existing.role = 'admin';
    }
    existing.lastLoginAt = now;
    existing.updatedAt = now;
    await persistUserMutation(map, existing);
    const token = signLocalJwt(existing);
    return { ok: true, user: toPublicUser(existing), token };
  }

  const randomSecret = crypto.randomBytes(32).toString('hex');
  const { salt, hash } = await hashPasswordScryptAsync(randomSecret);
  const newUser: StoredLocalUser = {
    uid: `usr_g_${crypto.randomBytes(10).toString('hex')}`,
    email,
    displayName: profile.name.slice(0, 40) || email.split('@')[0].slice(0, 24) || 'Cineasta',
    avatar: '🎬',
    avatarUrl: profile.picture,
    color: '#3B82F6',
    role: isConfiguredAdminEmail ? 'admin' : 'user',
    authProvider: 'google',
    googleSub: profile.sub,
    emailVerified: true,
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  await persistUserMutation(map, newUser);
  const token = signLocalJwt(newUser);
  return { ok: true, user: toPublicUser(newUser), token };
}

export function getLocalUserById(uid: string): PublicLocalUser | null {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) return null;
  const user = loadUsersSync().get(cleanUid);
  return user ? toPublicUser(user) : null;
}

export function getInMemoryUsersSummary(): {
  totalUsers: number;
  googleLinkedUsers: number;
  adminUsers: number;
  activeLast24h: number;
} {
  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  const users = Array.from(loadUsersSync().values());
  let googleLinkedUsers = 0;
  let adminUsers = 0;
  let activeLast24h = 0;
  for (const u of users) {
    if (u.googleSub || u.authProvider === 'google' || u.authProvider === 'hybrid') {
      googleLinkedUsers += 1;
    }
    if (u.role === 'admin') {
      adminUsers += 1;
    }
    if ((u.lastLoginAt ?? u.updatedAt) >= cutoff24h) {
      activeLast24h += 1;
    }
  }
  return {
    totalUsers: users.length,
    googleLinkedUsers,
    adminUsers,
    activeLast24h,
  };
}

export async function updateLocalUserProfileMetadata(
  uid: string,
  patch: { displayName?: string; avatar?: string; color?: string }
): Promise<PublicLocalUser | null> {
  const map = loadUsersSync();
  const existing = map.get(uid);
  if (!existing) return null;

  if (typeof patch.displayName === 'string' && patch.displayName.trim()) {
    existing.displayName = patch.displayName.trim().slice(0, 40);
  }
  if (typeof patch.avatar === 'string' && patch.avatar.trim()) {
    existing.avatar = patch.avatar.trim().slice(0, 16);
  }
  if (typeof patch.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(patch.color.trim())) {
    existing.color = patch.color.trim();
  }
  existing.updatedAt = Date.now();
  await persistUserMutation(map, existing);
  return toPublicUser(existing);
}

function safeUserDataRelPath(uid: string): string {
  const clean = String(uid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!clean) throw new Error('Invalid user id');
  return `user-data/${clean}.json`;
}

function createEmptyUserSync(uid: string): UserSyncDocument {
  const user = getLocalUserById(uid);
  const now = Date.now();
  return {
    uid,
    profile: {
      displayName: user?.displayName || 'Cineasta',
      avatar: user?.avatar || '🍿',
      color: user?.color || '#9146FF',
      updatedAt: now,
    },
    watchHistory: [],
    watchlist: [],
    favoriteChannels: [],
    savedRooms: [],
    friends: [],
    musicLibrary: null,
    updatedAt: now,
  };
}

function normalizeUserSyncDocument(uid: string, loaded: Partial<UserSyncDocument> | null | undefined): UserSyncDocument {
  const fallback = createEmptyUserSync(uid);
  const src = loaded || {};
  return {
    uid,
    profile: {
      displayName: src.profile?.displayName || fallback.profile.displayName,
      avatar: src.profile?.avatar || fallback.profile.avatar,
      color: src.profile?.color || fallback.profile.color,
      updatedAt: Number(src.profile?.updatedAt) || fallback.profile.updatedAt,
    },
    watchHistory: Array.isArray(src.watchHistory) ? src.watchHistory : [],
    watchlist: Array.isArray(src.watchlist) ? src.watchlist : [],
    favoriteChannels: Array.isArray(src.favoriteChannels) ? src.favoriteChannels : [],
    savedRooms: Array.isArray(src.savedRooms) ? src.savedRooms : [],
    friends: Array.isArray(src.friends) ? src.friends : [],
    musicLibrary: src.musicLibrary && typeof src.musicLibrary === 'object' ? src.musicLibrary : null,
    updatedAt: Number(src.updatedAt) || fallback.updatedAt,
  };
}

export async function loadUserSyncDocument(uid: string): Promise<UserSyncDocument> {
  const cached = userSyncCache.get(uid);
  if (cached) return cached;

  const redisDoc = await redisGetJson<Partial<UserSyncDocument>>(`auth:sync:${uid}`).catch(() => null);
  if (redisDoc && typeof redisDoc === 'object') {
    const normalized = normalizeUserSyncDocument(uid, redisDoc);
    userSyncCache.set(uid, normalized);
    return normalized;
  }

  const pgDoc = await loadUserSyncFromPostgres<Partial<UserSyncDocument>>(uid).catch(() => null);
  if (pgDoc && typeof pgDoc === 'object') {
    const normalized = normalizeUserSyncDocument(uid, pgDoc);
    userSyncCache.set(uid, normalized);
    void redisSetJson(`auth:sync:${uid}`, normalized, SYNC_REDIS_TTL_SEC).catch(() => {});
    return normalized;
  }

  const loaded = await readJsonFile<Partial<UserSyncDocument>>(safeUserDataRelPath(uid), {});
  const merged = normalizeUserSyncDocument(uid, loaded);
  userSyncCache.set(uid, merged);
  void Promise.all([
    saveUserSyncInPostgres(uid, merged, merged.updatedAt).catch(() => false),
    redisSetJson(`auth:sync:${uid}`, merged, SYNC_REDIS_TTL_SEC).catch(() => 'memory'),
  ]);
  return merged;
}

export async function saveUserSyncDocument(doc: UserSyncDocument): Promise<UserSyncDocument> {
  const next: UserSyncDocument = {
    ...doc,
    watchHistory: doc.watchHistory.slice(0, 80),
    watchlist: doc.watchlist.slice(0, 150),
    favoriteChannels: doc.favoriteChannels.slice(0, 100),
    savedRooms: doc.savedRooms.slice(0, 40),
    friends: doc.friends.slice(0, 100),
    updatedAt: Date.now(),
  };
  userSyncCache.set(next.uid, next);
  await Promise.all([
    writeJsonFileAtomic(safeUserDataRelPath(next.uid), next, { mode: 0o600 }),
    saveUserSyncInPostgres(next.uid, next, next.updatedAt).catch(() => false),
    redisSetJson(`auth:sync:${next.uid}`, next, SYNC_REDIS_TTL_SEC).catch(() => 'memory'),
  ]);
  return next;
}

