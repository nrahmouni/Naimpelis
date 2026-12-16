/**
 * @module server/services/providers/xtreamProvidersRepository
 * @description PostgreSQL 18 + Drizzle repository for Belix & Xtream providers with idempotent boot auto-seed,
 * manual_override protection for admin edits, masked public projection (never exposing plaintext passwords or URLs),
 * 6h catalog snapshot caching in PG, and chmod-0600 DATA_DIR fallback ONLY when PostgreSQL is offline in local dev.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { asc, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import {
  xtreamCatalogCache,
  xtreamProviders,
  type StoredXtreamAccountRecord,
} from '../../../src/db/schema.ts';
import {
  ALL_SEED_PROVIDERS,
  getConfiguredSeedProviders,
  CURRENT_XTREAM_SEED_VERSION,
  getAllProviders,
  maskProviderUsername,
  setProvidersRegistry,
  type DefaultProviderConfig,
  type ProviderKind,
  type XtreamAccountCredential,
} from '../../config/defaultProviders.ts';
import { ENV } from '../../config/env.ts';
import {
  ensurePostgresSchemaTables,
  getPostgresPool,
  isPostgresReady,
  isUndefinedTableError,
  recordPostgresOperationError,
} from '../../db/postgresClient.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { logger } from '../../utils/logger.ts';

export interface MaskedXtreamAccountView {
  index: number;
  maskedUsername: string;
  active: boolean;
}

export interface MaskedProviderAdminView {
  id: string;
  kind: ProviderKind;
  name: string;
  accentColor: string;
  enabled: boolean;
  hasBaseUrl: boolean;
  manualOverride: boolean;
  seedVersion: number;
  activeAccountCount: number;
  totalAccountCount: number;
  accounts: MaskedXtreamAccountView[];
  createdAt: number;
  updatedAt: number;
}

export interface UpsertAdminProviderInput {
  id: string;
  kind?: ProviderKind;
  name?: string;
  baseUrl?: string;
  accentColor?: string;
  enabled?: boolean;
  accounts?: Array<{ username: string; password?: string; active?: boolean }>;
  toggleAccountIndex?: number;
  toggleAccountActive?: boolean;
}

const LOCAL_FALLBACK_FILENAME = 'xtream-providers.json';

let seedPromise: Promise<DefaultProviderConfig[]> | null = null;
const memoryProvidersMeta = new Map<string, { createdAt: number; updatedAt: number }>();

function getLocalFallbackFilePath(): string {
  const dataRoot = path.resolve(ENV.dataDir);
  const resolved = path.resolve(dataRoot, LOCAL_FALLBACK_FILENAME);
  if (resolved !== dataRoot && !resolved.startsWith(dataRoot + path.sep)) {
    throw new Error('Invalid local providers path');
  }
  return resolved;
}

function getDrizzleDb() {
  const pool = getPostgresPool();
  if (!pool) return null;
  return drizzle(pool);
}

function normalizeAccounts(
  rawAccounts: ReadonlyArray<{ username: string; password: string; active?: boolean }>
): StoredXtreamAccountRecord[] {
  const seen = new Set<string>();
  const out: StoredXtreamAccountRecord[] = [];
  for (const acc of rawAccounts) {
    const username = String(acc.username || '');
    const password = String(acc.password || '');
    if (!username || !password) continue;
    const dedupeKey = `${username}\u0000${password}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({
      username,
      password,
      active: acc.active !== false,
    });
  }
  return out;
}

function mergeSeedAccountsPreservingState(
  existingAccounts: ReadonlyArray<StoredXtreamAccountRecord>,
  seedAccounts: ReadonlyArray<XtreamAccountCredential>
): StoredXtreamAccountRecord[] {
  const existingActiveByKey = new Map<string, boolean>();
  for (const acc of existingAccounts) {
    existingActiveByKey.set(`${acc.username}\u0000${acc.password}`, acc.active !== false);
  }
  return seedAccounts.map((seedAcc) => ({
    username: seedAcc.username,
    password: seedAcc.password,
    active: existingActiveByKey.get(`${seedAcc.username}\u0000${seedAcc.password}`) ?? seedAcc.active !== false,
  }));
}

async function writeLocalFallbackProvidersFile(list: ReadonlyArray<DefaultProviderConfig>): Promise<void> {
  if (ENV.nodeEnv === 'test' || process.env.VITEST) return;
  try {
    const filePath = getLocalFallbackFilePath();
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(list, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.chmod(filePath, 0o600).catch(() => {});
  } catch {
    // ignore local dev fallback write failure
  }
}

async function readLocalFallbackProvidersFile(): Promise<DefaultProviderConfig[] | null> {
  if (ENV.nodeEnv === 'test' || process.env.VITEST) return null;
  try {
    const filePath = getLocalFallbackFilePath();
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed.filter(
      (p): p is DefaultProviderConfig =>
        Boolean(p && typeof p.id === 'string' && typeof p.baseUrl === 'string' && Array.isArray(p.accounts))
    );
  } catch {
    return null;
  }
}

function sortProvidersCanonically(list: DefaultProviderConfig[]): DefaultProviderConfig[] {
  const seedOrder = new Map(ALL_SEED_PROVIDERS.map((s, idx) => [s.id, idx]));
  return [...list].sort((a, b) => {
    const ka = (a.kind || 'xtream') === 'belix' ? 0 : 1;
    const kb = (b.kind || 'xtream') === 'belix' ? 0 : 1;
    if (ka !== kb) return ka - kb;
    const sa = seedOrder.get(a.id);
    const sb = seedOrder.get(b.id);
    if (sa !== undefined && sb !== undefined) return sa - sb;
    if (sa !== undefined) return -1;
    if (sb !== undefined) return 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Idempotently ensures Belix + all 7 canonical Xtream providers exist in PostgreSQL 18.
 * Never overwrites manual admin overrides (`manual_override = true`).
 */
export async function ensureSeededXtreamProviders(): Promise<DefaultProviderConfig[]> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const now = Date.now();
    const db = getDrizzleDb();
    const configuredSeeds = getConfiguredSeedProviders();
    const privateConfig = Boolean(process.env.XTREAM_PROVIDERS_JSON?.trim());

    if (!db || !isPostgresReady()) {
      const localList = await readLocalFallbackProvidersFile();
      if (localList && localList.length > 0) {
        const existingMap = new Map(localList.map((p) => [p.id, p]));
        let changed = false;
        for (const seed of configuredSeeds) {
          const prev = existingMap.get(seed.id);
          if (!prev) {
            existingMap.set(seed.id, seed);
            changed = true;
          } else if (!prev.manualOverride && (privateConfig || (prev.seedVersion || 1) < CURRENT_XTREAM_SEED_VERSION)) {
            existingMap.set(seed.id, {
              ...seed,
              accounts: mergeSeedAccountsPreservingState(normalizeAccounts(prev.accounts), seed.accounts),
            });
            changed = true;
          }
        }
        const merged = sortProvidersCanonically(Array.from(existingMap.values()));
        setProvidersRegistry(merged);
        if (changed) {
          await writeLocalFallbackProvidersFile(merged);
        }
        return merged;
      }

      const seededDefaults = sortProvidersCanonically(configuredSeeds);
      setProvidersRegistry(seededDefaults);
      await writeLocalFallbackProvidersFile(seededDefaults);
      return seededDefaults;
    }

    const seedPostgresOnce = async (activeDb: ReturnType<typeof drizzle>) => {
      const existingRows = await activeDb.select().from(xtreamProviders).orderBy(asc(xtreamProviders.createdAt));
      const existingById = new Map(existingRows.map((row) => [row.id, row]));

      for (const seed of configuredSeeds) {
        const existing = existingById.get(seed.id);
        const seedAccounts = normalizeAccounts(seed.accounts);

        if (!existing) {
          await db
            .insert(xtreamProviders)
            .values({
              id: seed.id,
              kind: seed.kind || 'xtream',
              name: seed.name,
              baseUrl: seed.baseUrl,
              accentColor: seed.accentColor,
              enabled: seed.enabled !== false,
              accounts: seedAccounts,
              seedVersion: CURRENT_XTREAM_SEED_VERSION,
              manualOverride: false,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing({ target: xtreamProviders.id });
          continue;
        }

        if (existing.manualOverride) {
          continue;
        }

        const existingAccounts = Array.isArray(existing.accounts) ? existing.accounts : [];
        const seedKeySet = new Set(seedAccounts.map((a) => `${a.username}\u0000${a.password}`));
        const existingKeySet = new Set(existingAccounts.map((a) => `${a.username}\u0000${a.password}`));
        const accountsMismatch =
          seedAccounts.some((a) => !existingKeySet.has(`${a.username}\u0000${a.password}`)) ||
          existingAccounts.some((a) => !seedKeySet.has(`${a.username}\u0000${a.password}`));

        if (
          existing.seedVersion < CURRENT_XTREAM_SEED_VERSION ||
          existing.baseUrl !== seed.baseUrl ||
          existing.name !== seed.name ||
          (privateConfig && existing.enabled !== (seed.enabled !== false)) ||
          accountsMismatch
        ) {
          const mergedAccounts = mergeSeedAccountsPreservingState(existingAccounts, seed.accounts);
          await db
            .update(xtreamProviders)
            .set({
              kind: seed.kind || 'xtream',
              name: seed.name,
              baseUrl: seed.baseUrl,
              accentColor: seed.accentColor,
              accounts: mergedAccounts,
              ...(privateConfig ? { enabled: seed.enabled !== false } : {}),
              seedVersion: CURRENT_XTREAM_SEED_VERSION,
              updatedAt: now,
            })
            .where(eq(xtreamProviders.id, seed.id));
        }
      }

      const freshRows = await activeDb.select().from(xtreamProviders).orderBy(asc(xtreamProviders.createdAt));
      const mapped: DefaultProviderConfig[] = sortProvidersCanonically(
        freshRows.map((r) => {
          memoryProvidersMeta.set(r.id, { createdAt: r.createdAt, updatedAt: r.updatedAt });
          return {
            id: r.id,
            kind: r.kind === 'belix' ? 'belix' : 'xtream',
            name: r.name,
            baseUrl: r.baseUrl,
            accentColor: r.accentColor,
            enabled: r.enabled,
            seedVersion: r.seedVersion,
            manualOverride: r.manualOverride,
            accounts: Array.isArray(r.accounts) ? r.accounts : [],
          };
        })
      );
      setProvidersRegistry(mapped);
      logger.info(
        {
          providersCount: mapped.length,
          belixEnabled: mapped.some((p) => p.kind === 'belix' && p.enabled !== false),
        },
        'xtream_providers_seeded_postgres'
      );
      return mapped;
    };

    try {
      return await seedPostgresOnce(db);
    } catch (err) {
      if (isUndefinedTableError(err)) {
        const repaired = await ensurePostgresSchemaTables();
        const refreshedDb = repaired ? getDrizzleDb() : null;
        if (refreshedDb) {
          try {
            return await seedPostgresOnce(refreshedDb);
          } catch (retryErr) {
            err = retryErr;
          }
        }
      }
      recordPostgresOperationError('xtream_providers_seed', err);
      logger.warn({ err }, 'xtream_providers_postgres_seed_fallback');
      return getAllProviders({ includeDisabled: true });
    }
  })().finally(() => {
    seedPromise = null;
  });

  return seedPromise;
}

export async function listProvidersForAdmin(): Promise<MaskedProviderAdminView[]> {
  const db = getDrizzleDb();
  let list: DefaultProviderConfig[] = [];
  if (db && isPostgresReady()) {
    const rows = await db.select().from(xtreamProviders).orderBy(asc(xtreamProviders.createdAt));
    if (rows.length > 0) {
      list = sortProvidersCanonically(
        rows.map((r) => {
          memoryProvidersMeta.set(r.id, { createdAt: r.createdAt, updatedAt: r.updatedAt });
          return {
            id: r.id,
            kind: r.kind === 'belix' ? 'belix' : 'xtream',
            name: r.name,
            baseUrl: r.baseUrl,
            accentColor: r.accentColor,
            enabled: r.enabled,
            seedVersion: r.seedVersion,
            manualOverride: r.manualOverride,
            accounts: Array.isArray(r.accounts) ? r.accounts : [],
          };
        })
      );
      setProvidersRegistry(list);
    }
  }
  if (list.length === 0) {
    list = sortProvidersCanonically(getAllProviders({ includeDisabled: true }));
  }

  return list.map((p) => {
    const meta = memoryProvidersMeta.get(p.id);
    const accounts = p.accounts || [];
    return {
      id: p.id,
      kind: p.kind === 'belix' ? 'belix' : 'xtream',
      name: p.name,
      accentColor: p.accentColor,
      enabled: p.enabled !== false,
      hasBaseUrl: Boolean(p.baseUrl),
      manualOverride: Boolean(p.manualOverride),
      seedVersion: p.seedVersion || CURRENT_XTREAM_SEED_VERSION,
      activeAccountCount: accounts.filter((a) => a.active !== false).length,
      totalAccountCount: accounts.length,
      accounts: accounts.map((acc, index) => ({
        index,
        maskedUsername: maskProviderUsername(acc.username),
        active: acc.active !== false,
      })),
      createdAt: meta?.createdAt || 0,
      updatedAt: meta?.updatedAt || 0,
    };
  });
}

export async function upsertProviderFromAdmin(
  input: UpsertAdminProviderInput
): Promise<MaskedProviderAdminView> {
  const cleanId = String(input.id || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleanId) {
    throw new Error('ID de proveedor inválido.');
  }

  const existing = getAllProviders({ includeDisabled: true }).find((p) => p.id === cleanId);
  const rawBaseUrl = String(input.baseUrl ?? existing?.baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!rawBaseUrl) {
    throw new Error('URL base del servidor Xtream requerida.');
  }
  const parsedUrl = await assertSafeProxyUrl(
    /^https?:\/\//i.test(rawBaseUrl) ? rawBaseUrl : `http://${rawBaseUrl}`
  );

  let nextAccounts: StoredXtreamAccountRecord[];
  if (Array.isArray(input.accounts)) {
    const existingByUser = new Map(
      (existing?.accounts || []).map((a) => [a.username, a.password])
    );
    const mergedInputs = input.accounts
      .map((a) => {
        const username = String(a.username || '');
        const password = String(a.password || '') || existingByUser.get(username) || '';
        return { username, password, active: a.active !== false };
      })
      .filter((a) => a.username && a.password);
    nextAccounts = normalizeAccounts(mergedInputs);
  } else {
    nextAccounts = normalizeAccounts(existing?.accounts || []);
  }

  if (
    typeof input.toggleAccountIndex === 'number' &&
    input.toggleAccountIndex >= 0 &&
    input.toggleAccountIndex < nextAccounts.length
  ) {
    const targetAcc = nextAccounts[input.toggleAccountIndex];
    if (targetAcc) {
      targetAcc.active =
        typeof input.toggleAccountActive === 'boolean'
          ? input.toggleAccountActive
          : !targetAcc.active;
    }
  }

  if (nextAccounts.length === 0) {
    throw new Error('El proveedor debe tener al menos una cuenta Xtream válida.');
  }

  const now = Date.now();
  const nextRecord: DefaultProviderConfig = {
    id: cleanId,
    kind: input.kind === 'belix' || existing?.kind === 'belix' ? 'belix' : 'xtream',
    name: String(input.name || existing?.name || cleanId).trim().slice(0, 64),
    baseUrl: parsedUrl.origin,
    accentColor: String(input.accentColor || existing?.accentColor || '#8B5CF6').trim(),
    enabled: typeof input.enabled === 'boolean' ? input.enabled : existing?.enabled !== false,
    accounts: nextAccounts,
    seedVersion: CURRENT_XTREAM_SEED_VERSION,
    manualOverride: true,
  };

  const db = getDrizzleDb();
  if (db && isPostgresReady()) {
    await db
      .insert(xtreamProviders)
      .values({
        id: nextRecord.id,
        kind: nextRecord.kind || 'xtream',
        name: nextRecord.name,
        baseUrl: nextRecord.baseUrl,
        accentColor: nextRecord.accentColor,
        enabled: nextRecord.enabled !== false,
        accounts: nextAccounts,
        seedVersion: CURRENT_XTREAM_SEED_VERSION,
        manualOverride: true,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: xtreamProviders.id,
        set: {
          kind: nextRecord.kind || 'xtream',
          name: nextRecord.name,
          baseUrl: nextRecord.baseUrl,
          accentColor: nextRecord.accentColor,
          enabled: nextRecord.enabled !== false,
          accounts: nextAccounts,
          manualOverride: true,
          updatedAt: now,
        },
      });
  }

  const currentList = getAllProviders({ includeDisabled: true }).filter((p) => p.id !== nextRecord.id);
  currentList.push(nextRecord);
  const sorted = sortProvidersCanonically(currentList);
  setProvidersRegistry(sorted);
  memoryProvidersMeta.set(nextRecord.id, {
    createdAt: memoryProvidersMeta.get(nextRecord.id)?.createdAt || now,
    updatedAt: now,
  });

  if (!db || !isPostgresReady()) {
    await writeLocalFallbackProvidersFile(sorted);
  }

  const views = await listProvidersForAdmin();
  const found = views.find((v) => v.id === nextRecord.id);
  if (!found) {
    throw new Error('Error al leer proveedor guardado.');
  }
  return found;
}

const XTREAM_PG_MAX_PAYLOAD_BYTES = 3 * 1024 * 1024;

export async function saveProviderCatalogSnapshotToPostgres(params: {
  providerId: string;
  syncedAt: number;
  expiresAt: number;
  counts: { live: number; movies: number; series: number; total: number };
  payload: Record<string, unknown>;
}): Promise<boolean> {
  const db = getDrizzleDb();
  if (!db || !isPostgresReady()) return false;
  try {
    const estimatedBytes = Buffer.byteLength(JSON.stringify(params.payload), 'utf8');
    if (estimatedBytes > XTREAM_PG_MAX_PAYLOAD_BYTES) {
      logger.debug(
        { providerId: params.providerId, estimatedBytes },
        'xtream_pg_catalog_save_skipped_oversized_payload'
      );
      return false;
    }
  } catch {
    return false;
  }
  try {
    await db
      .insert(xtreamCatalogCache)
      .values({
        providerId: params.providerId,
        syncedAt: params.syncedAt,
        expiresAt: params.expiresAt,
        counts: params.counts,
        payload: params.payload,
      })
      .onConflictDoUpdate({
        target: xtreamCatalogCache.providerId,
        set: {
          syncedAt: params.syncedAt,
          expiresAt: params.expiresAt,
          counts: params.counts,
          payload: params.payload,
        },
      });
    return true;
  } catch (err) {
    if (isUndefinedTableError(err) && (await ensurePostgresSchemaTables())) {
      const refreshedDb = getDrizzleDb();
      if (refreshedDb) {
        try {
          await refreshedDb
            .insert(xtreamCatalogCache)
            .values({
              providerId: params.providerId,
              syncedAt: params.syncedAt,
              expiresAt: params.expiresAt,
              counts: params.counts,
              payload: params.payload,
            })
            .onConflictDoUpdate({
              target: xtreamCatalogCache.providerId,
              set: {
                syncedAt: params.syncedAt,
                expiresAt: params.expiresAt,
                counts: params.counts,
                payload: params.payload,
              },
            });
          return true;
        } catch (retryErr) {
          err = retryErr;
        }
      }
    }
    recordPostgresOperationError('xtream_pg_catalog_save', err);
    logger.warn({ err, providerId: params.providerId }, 'xtream_pg_catalog_save_failed');
    return false;
  }
}

export async function loadProviderCatalogSnapshotFromPostgres<T = Record<string, unknown>>(
  providerId: string,
  maxAgeMs = 6 * 60 * 60 * 1000
): Promise<{ syncedAt: number; payload: T } | null> {
  const db = getDrizzleDb();
  if (!db || !isPostgresReady()) return null;
  try {
    const rows = await db
      .select()
      .from(xtreamCatalogCache)
      .where(eq(xtreamCatalogCache.providerId, providerId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const now = Date.now();
    if (row.expiresAt <= now || now - row.syncedAt > maxAgeMs) {
      return null;
    }
    return {
      syncedAt: row.syncedAt,
      payload: row.payload as T,
    };
  } catch (err) {
    if (isUndefinedTableError(err)) {
      await ensurePostgresSchemaTables();
    }
    recordPostgresOperationError('xtream_pg_catalog_load', err);
    return null;
  }
}
