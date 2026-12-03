import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { reactLabWorkspaces } from '../../src/db/schema.ts';
import {
  createEmptyLabState,
  deriveUserCodeFromSeed,
  mergeReactLabStates,
  migrateReactLabState,
  normalizeReactLabUserCode,
  type GoogleAccountBinding,
  type ReactLabPersistedState,
} from '../../src/shared/reactLabMerge.ts';
import { logger } from '../utils/logger.ts';

const DISK_STORE_PATH = '/tmp/riffantv-react-lab.json';

interface StoredWorkspaceRecord {
  userCode: string;
  googleSub: string | null;
  email: string | null;
  name: string | null;
  picture: string | null;
  writeSecretHash: string | null;
  revision: number;
  state: ReactLabPersistedState;
  updatedAt: number;
}

export interface SyncStore {
  readonly driver: 'postgres-drizzle' | 'disk-atomic';
  findByCode(userCode: string): Promise<StoredWorkspaceRecord | null>;
  findUserCodeByGoogleSub(googleSub: string): Promise<string | null>;
  upsert(record: StoredWorkspaceRecord): Promise<void>;
}

function hashWriteSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function generateWriteSecret(): string {
  return crypto.randomBytes(24).toString('hex');
}

function verifySecretHash(candidateSecret: string | undefined, storedHash: string | null): boolean {
  if (!storedHash) return true;
  if (!candidateSecret || !candidateSecret.trim()) return false;
  const candidateHash = hashWriteSecret(candidateSecret.trim());
  const a = Buffer.from(candidateHash, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

class FileSyncStore implements SyncStore {
  public readonly driver = 'disk-atomic' as const;
  private readonly memory = new Map<string, StoredWorkspaceRecord>();
  private loaded = false;
  private warnedFallback = false;

  private async ensureLoaded(): Promise<void> {
    if (!this.warnedFallback) {
      this.warnedFallback = true;
      logger.warn(
        { diskPath: DISK_STORE_PATH },
        'react_lab_file_sync_store_active_dev_only: DATABASE_URL/SQL_* not configured, using atomic disk store fallback'
      );
    }
    if (this.loaded) return;
    this.loaded = true;
    try {
      if (fs.existsSync(DISK_STORE_PATH)) {
        const raw = await fs.promises.readFile(DISK_STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Record<string, StoredWorkspaceRecord>;
        if (parsed && typeof parsed === 'object') {
          for (const [key, val] of Object.entries(parsed)) {
            if (val && typeof val.userCode === 'string' && val.state) {
              this.memory.set(key, {
                ...val,
                writeSecretHash: val.writeSecretHash || null,
                state: migrateReactLabState(val.state, val.userCode),
              });
            }
          }
        }
      }
    } catch {
      // ignore corrupted fallback file
    }
  }

  private async flushAtomic(): Promise<void> {
    const obj: Record<string, StoredWorkspaceRecord> = {};
    for (const [key, value] of this.memory.entries()) {
      obj[key] = value;
    }
    const tmpPath = `${DISK_STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.mkdir(path.dirname(DISK_STORE_PATH), { recursive: true });
    await fs.promises.writeFile(tmpPath, JSON.stringify(obj), 'utf8');
    await fs.promises.rename(tmpPath, DISK_STORE_PATH);
  }

  public async findByCode(userCode: string): Promise<StoredWorkspaceRecord | null> {
    await this.ensureLoaded();
    return this.memory.get(userCode) || null;
  }

  public async findUserCodeByGoogleSub(googleSub: string): Promise<string | null> {
    await this.ensureLoaded();
    for (const rec of this.memory.values()) {
      if (rec.googleSub === googleSub) return rec.userCode;
    }
    return null;
  }

  public async upsert(record: StoredWorkspaceRecord): Promise<void> {
    await this.ensureLoaded();
    this.memory.set(record.userCode, record);
    await this.flushAtomic();
  }
}

class PostgresSyncStore implements SyncStore {
  public readonly driver = 'postgres-drizzle' as const;
  constructor(private readonly db: ReturnType<typeof drizzle>) {}

  public async findByCode(userCode: string): Promise<StoredWorkspaceRecord | null> {
    const rows = await this.db
      .select()
      .from(reactLabWorkspaces)
      .where(eq(reactLabWorkspaces.userCode, userCode))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const state = migrateReactLabState(row.stateJson, userCode);
    return {
      userCode,
      googleSub: row.googleSub,
      email: row.email,
      name: row.name,
      picture: row.picture,
      writeSecretHash: row.writeSecretHash || null,
      revision: row.revision,
      state: {
        ...state,
        userCode,
        revision: row.revision,
        googleAccount:
          row.googleSub && row.email
            ? {
                sub: row.googleSub,
                email: row.email,
                name: row.name || row.email,
                picture: row.picture || undefined,
              }
            : state.googleAccount || null,
      },
      updatedAt: row.updatedAt ? new Date(row.updatedAt).getTime() : Date.now(),
    };
  }

  public async findUserCodeByGoogleSub(googleSub: string): Promise<string | null> {
    const bySub = await this.db
      .select({ userCode: reactLabWorkspaces.userCode })
      .from(reactLabWorkspaces)
      .where(eq(reactLabWorkspaces.googleSub, googleSub))
      .limit(1);
    return bySub[0]?.userCode || null;
  }

  public async upsert(record: StoredWorkspaceRecord): Promise<void> {
    await this.db
      .insert(reactLabWorkspaces)
      .values({
        userCode: record.userCode,
        googleSub: record.googleSub,
        email: record.email,
        name: record.name,
        picture: record.picture,
        writeSecretHash: record.writeSecretHash,
        revision: record.revision,
        stateJson: record.state as unknown as Record<string, unknown>,
        updatedAt: new Date(record.updatedAt),
      })
      .onConflictDoUpdate({
        target: reactLabWorkspaces.userCode,
        set: {
          googleSub: record.googleSub,
          email: record.email,
          name: record.name,
          picture: record.picture,
          writeSecretHash: record.writeSecretHash,
          revision: record.revision,
          stateJson: record.state as unknown as Record<string, unknown>,
          updatedAt: new Date(record.updatedAt),
        },
      });
  }
}

const fallbackStore = new FileSyncStore();
let pgPool: pg.Pool | null = null;
let pgStore: PostgresSyncStore | null = null;
let pgInitialized = false;

function resolvePostgresConnectionString(): string | null {
  const directUrl = String(process.env.DATABASE_URL || '').trim();
  if (directUrl) return directUrl;
  const host = String(process.env.SQL_HOST || '').trim();
  const dbName = String(process.env.SQL_DB_NAME || '').trim();
  const user = String(process.env.SQL_USER || '').trim();
  const password = String(process.env.SQL_PASSWORD || '').trim();
  const port = Number(process.env.SQL_PORT || 5432);
  if (host && dbName && user) {
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(dbName)}`;
  }
  return null;
}

async function resolveActiveStore(): Promise<SyncStore> {
  if (pgInitialized) return pgStore || fallbackStore;
  pgInitialized = true;
  const connStr = resolvePostgresConnectionString();
  if (!connStr) return fallbackStore;

  try {
    pgPool = new pg.Pool({
      connectionString: connStr,
      max: 4,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 3_500,
    });
    await pgPool.query('SELECT 1');
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS react_lab_workspaces (
        user_code TEXT PRIMARY KEY,
        google_sub TEXT UNIQUE,
        email TEXT,
        name TEXT,
        picture TEXT,
        write_secret_hash TEXT,
        revision INTEGER NOT NULL DEFAULT 1,
        state_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE react_lab_workspaces ADD COLUMN IF NOT EXISTS write_secret_hash TEXT;
    `);
    pgStore = new PostgresSyncStore(drizzle(pgPool));
    return pgStore;
  } catch (err) {
    logger.warn({ err }, 'react_lab_postgres_fallback_to_disk');
    try {
      await pgPool?.end();
    } catch {
      // ignore
    }
    pgPool = null;
    pgStore = null;
    return fallbackStore;
  }
}

export interface SyncWorkspaceResult {
  found: boolean;
  forbidden?: boolean;
  userCode: string;
  revision: number;
  state: ReactLabPersistedState;
  googleAccount: GoogleAccountBinding | null;
  driver: 'postgres-drizzle' | 'disk-atomic';
  issuedWriteSecret?: string;
}

export async function loadReactLabWorkspace(rawUserCode: string): Promise<SyncWorkspaceResult | null> {
  const userCode = normalizeReactLabUserCode(rawUserCode);
  if (!userCode) return null;

  const store = await resolveActiveStore();
  let hit: StoredWorkspaceRecord | null = null;
  try {
    hit = await store.findByCode(userCode);
  } catch (err) {
    logger.warn({ err }, 'react_lab_load_primary_error_falling_back');
    hit = await fallbackStore.findByCode(userCode);
  }

  if (!hit) {
    return {
      found: false,
      userCode,
      revision: 0,
      state: createEmptyLabState(userCode),
      googleAccount: null,
      driver: store.driver,
    };
  }

  return {
    found: true,
    userCode,
    revision: hit.revision,
    state: hit.state,
    googleAccount: hit.googleSub
      ? {
          sub: hit.googleSub,
          email: hit.email || '',
          name: hit.name || '',
          picture: hit.picture || undefined,
        }
      : hit.state.googleAccount || null,
    driver: store.driver,
  };
}

export async function saveAndMergeReactLabWorkspace(params: {
  rawUserCode: string;
  incomingState: ReactLabPersistedState;
  writeSecret?: string;
  trustedGoogleOwner?: GoogleAccountBinding | null;
}): Promise<SyncWorkspaceResult | null> {
  const userCode = normalizeReactLabUserCode(params.rawUserCode);
  if (!userCode) return null;

  const store = await resolveActiveStore();
  let existing: StoredWorkspaceRecord | null = null;
  try {
    existing = await store.findByCode(userCode);
  } catch (err) {
    logger.warn({ err }, 'react_lab_save_lookup_fallback');
    existing = await fallbackStore.findByCode(userCode);
  }

  // Ownership check: if workspace already has a writeSecretHash, caller must match either
  // X-Lab-Write-Secret or verified Google JWT matching existing googleSub
  const matchesVerifiedGoogle = Boolean(
    params.trustedGoogleOwner &&
      existing?.googleSub &&
      params.trustedGoogleOwner.sub === existing.googleSub
  );

  if (existing && existing.writeSecretHash && !matchesVerifiedGoogle) {
    if (!verifySecretHash(params.writeSecret, existing.writeSecretHash)) {
      return {
        found: true,
        forbidden: true,
        userCode,
        revision: existing.revision,
        state: existing.state,
        googleAccount: existing.state.googleAccount || null,
        driver: store.driver,
      };
    }
  }

  let issuedWriteSecret: string | undefined;
  let nextSecretHash = existing?.writeSecretHash || null;
  if (!nextSecretHash || matchesVerifiedGoogle) {
    if (!nextSecretHash) {
      issuedWriteSecret = generateWriteSecret();
      nextSecretHash = hashWriteSecret(issuedWriteSecret);
    } else if (matchesVerifiedGoogle && !params.writeSecret) {
      issuedWriteSecret = generateWriteSecret();
      nextSecretHash = hashWriteSecret(issuedWriteSecret);
    }
  }

  const incomingClean = migrateReactLabState(params.incomingState, userCode);
  const incomingNormalized: ReactLabPersistedState = {
    ...incomingClean,
    userCode,
    googleAccount: params.trustedGoogleOwner ?? incomingClean.googleAccount ?? null,
  };

  const mergedState = existing
    ? mergeReactLabStates(incomingNormalized, existing.state)
    : incomingNormalized;
  const nextRevision = Math.max((existing?.revision || 0) + 1, incomingNormalized.revision || 1);
  const resolvedGoogle =
    params.trustedGoogleOwner ?? mergedState.googleAccount ?? (existing?.googleSub
      ? {
          sub: existing.googleSub,
          email: existing.email || '',
          name: existing.name || '',
          picture: existing.picture || undefined,
        }
      : null);

  const finalState: ReactLabPersistedState = {
    ...mergedState,
    userCode,
    revision: nextRevision,
    updatedAt: Math.max(mergedState.updatedAt || 0, Date.now()),
    googleAccount: resolvedGoogle,
  };

  const recordToPersist: StoredWorkspaceRecord = {
    userCode,
    googleSub: resolvedGoogle?.sub || null,
    email: resolvedGoogle?.email || null,
    name: resolvedGoogle?.name || null,
    picture: resolvedGoogle?.picture || null,
    writeSecretHash: nextSecretHash,
    revision: nextRevision,
    state: finalState,
    updatedAt: Date.now(),
  };

  try {
    await store.upsert(recordToPersist);
    return {
      found: true,
      userCode,
      revision: nextRevision,
      state: finalState,
      googleAccount: resolvedGoogle,
      driver: store.driver,
      issuedWriteSecret,
    };
  } catch (err) {
    logger.warn({ err }, 'react_lab_save_primary_fallback_disk');
    await fallbackStore.upsert(recordToPersist);
    return {
      found: true,
      userCode,
      revision: nextRevision,
      state: finalState,
      googleAccount: resolvedGoogle,
      driver: 'disk-atomic',
      issuedWriteSecret,
    };
  }
}

export async function linkGoogleIdentityToReactLab(params: {
  googleAccount: GoogleAccountBinding;
  preferredUserCode?: string;
  localState?: ReactLabPersistedState;
}): Promise<SyncWorkspaceResult> {
  const { googleAccount, preferredUserCode, localState } = params;
  const store = await resolveActiveStore();
  let matchedUserCode = await store.findUserCodeByGoogleSub(googleAccount.sub).catch(() => null);
  if (!matchedUserCode && store !== fallbackStore) {
    matchedUserCode = await fallbackStore.findUserCodeByGoogleSub(googleAccount.sub);
  }

  const normalizedPreferred = preferredUserCode
    ? normalizeReactLabUserCode(preferredUserCode)
    : '';
  const targetCode =
    matchedUserCode ||
    normalizedPreferred ||
    deriveUserCodeFromSeed(`google:${googleAccount.sub}`);

  const baseState = localState || createEmptyLabState(targetCode);
  const saved = await saveAndMergeReactLabWorkspace({
    rawUserCode: targetCode,
    incomingState: baseState,
    trustedGoogleOwner: googleAccount,
  });

  if (!saved) {
    return {
      found: true,
      userCode: targetCode,
      revision: 1,
      state: { ...baseState, userCode: targetCode, googleAccount },
      googleAccount,
      driver: store.driver,
    };
  }
  return saved;
}
